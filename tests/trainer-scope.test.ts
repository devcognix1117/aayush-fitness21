import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

// ── Session + in-memory Prisma fake ─────────────────────────────────────────
// The fake understands just enough of Prisma's `where` (equality, null, AND/OR, nested
// relations, { in }) to prove that the scope filters really exclude other trainers' rows.
const getServerSession = vi.fn();
vi.mock("next-auth", () => ({ getServerSession: (...args: unknown[]) => getServerSession(...args) }));
vi.mock("@/lib/auth", () => ({ authOptions: {} }));

type Row = Record<string, unknown>;
const { db, fakePrisma } = vi.hoisted(() => {
const db: Record<string, Row[]> = {};

function matches(row: Row | null | undefined, where: Row | undefined): boolean {
  if (!where) return true;
  if (!row) return false;
  return Object.entries(where).every(([key, cond]) => {
    if (key === "AND") return (cond as Row[]).every((w) => matches(row, w));
    if (key === "OR") return (cond as Row[]).some((w) => matches(row, w));
    const value = row[key];
    if (cond === null || typeof cond !== "object" || cond instanceof Date) return value === cond;
    const c = cond as Row;
    if ("in" in c) return (c.in as unknown[]).includes(value);
    if ("contains" in c) return String(value ?? "").toLowerCase().includes(String(c.contains).toLowerCase());
    // relation filter, e.g. member: { assignedTrainerId: "t1" }
    const rel = typeof value === "string" ? db[relationTable(key)]?.find((r) => r.id === value) : (value as Row | undefined);
    return matches(rel, c);
  });
}
function relationTable(key: string) {
  return { member: "member", trainer: "trainer" }[key] ?? key;
}
// Relation fields stored as foreign keys: memberProgress.member → memberId etc.
function withRelations(table: string, row: Row): Row {
  if (table === "workoutPlan" || table === "memberProgress") {
    return { ...row, member: row.memberId ? db.member.find((m) => m.id === row.memberId) ?? null : null };
  }
  return row;
}

function model(table: string) {
  const rows = () => (db[table] ??= []).map((r) => withRelations(table, r));
  return {
    findMany: vi.fn(async ({ where }: { where?: Row } = {}) => rows().filter((r) => matches(r, where))),
    findFirst: vi.fn(async ({ where }: { where?: Row } = {}) => rows().find((r) => matches(r, where)) ?? null),
    findUnique: vi.fn(async ({ where }: { where: Row }) => rows().find((r) => matches(r, where)) ?? null),
    count: vi.fn(async ({ where }: { where?: Row } = {}) => rows().filter((r) => matches(r, where)).length),
    create: vi.fn(async ({ data }: { data: Row }) => {
      const row = { id: `${table}-${(db[table] ??= []).length + 1}`, createdAt: new Date(), updatedAt: new Date(), deletedAt: null, ...data };
      db[table].push(row);
      return row;
    }),
    createMany: vi.fn(async ({ data }: { data: Row[] }) => ({ count: data.length })),
    update: vi.fn(async ({ where, data }: { where: Row; data: Row }) => {
      const row = db[table].find((r) => r.id === where.id)!;
      Object.assign(row, data);
      return row;
    }),
    delete: vi.fn(async ({ where }: { where: Row }) => {
      db[table] = db[table].filter((r) => r.id !== where.id);
      return {};
    }),
    deleteMany: vi.fn(async () => ({ count: 0 })),
  };
}

const fakePrisma: Record<string, unknown> = {};
for (const t of ["member", "trainer", "adminUser", "workoutPlan", "workoutExercise", "memberProgress", "auditLog"]) fakePrisma[t] = model(t);
fakePrisma.$transaction = async (fn: (tx: unknown) => unknown) => fn(fakePrisma);

// adminUser.findUnique({ select: { staff: { select: { trainer } } } }) → trainer profile linkage
(fakePrisma.adminUser as { findUnique: unknown }).findUnique = vi.fn(async ({ where }: { where: { id: string } }) => {
  const u = db.adminUser.find((a) => a.id === where.id);
  if (!u) return null;
  const trainer = db.trainer.find((t) => t.id === u.trainerId) ?? null;
  return { staffId: `staff-${u.id}`, staff: { trainer: trainer ? { id: trainer.id, deletedAt: trainer.deletedAt ?? null } : null } };
});
  return { db, fakePrisma };
});
vi.mock("@/lib/prisma", () => ({ prisma: fakePrisma }));

import { GET as listMembers } from "@/app/api/members/route";
import { GET as getMember } from "@/app/api/members/[id]/route";
import { GET as memberProgress, POST as addMemberProgress } from "@/app/api/members/[id]/progress/route";
import { GET as listWorkouts, POST as createWorkout } from "@/app/api/workouts/route";
import { GET as getWorkout, PATCH as patchWorkout, DELETE as deleteWorkout } from "@/app/api/workouts/[id]/route";
import { POST as assignWorkout } from "@/app/api/workouts/[id]/assign/route";
import { GET as listProgress } from "@/app/api/progress/route";
import { PATCH as patchProgress } from "@/app/api/progress/[id]/route";
import { setRateLimitStore, MemoryStore } from "@/lib/rate-limit";
import {
  ALL_SCOPE,
  NO_TRAINER,
  canAccessMember,
  canEditWorkout,
  canViewWorkout,
  effectiveTrainerId,
  memberScopeWhere,
  progressScopeWhere,
  scopeForRole,
  workoutScopeWhere,
} from "@/lib/scope";

// ── Fixtures: two trainers (cuid-shaped ids so validators accept them) ─────
const T_RAHUL = "ctrainerrahul000000000001";
const T_SNEHA = "ctrainersneha000000000002";
const M_RAHUL = "cmemberrahul0000000000001";
const M_SNEHA = "cmembersneha0000000000002";
const M_NONE = "cmembernone00000000000003";

function reset() {
  for (const k of Object.keys(db)) delete db[k];
  db.trainer = [
    { id: T_RAHUL, fullName: "Rahul Patil", deletedAt: null },
    { id: T_SNEHA, fullName: "Sneha Kulkarni", deletedAt: null },
  ];
  db.adminUser = [
    { id: "u-rahul", trainerId: T_RAHUL },
    { id: "u-sneha", trainerId: T_SNEHA },
    { id: "u-orphan", trainerId: null },
    { id: "u-manager", trainerId: null },
  ];
  db.member = [
    { id: M_RAHUL, firstName: "Arjun", lastName: "Naik", assignedTrainerId: T_RAHUL, deletedAt: null, createdAt: new Date() },
    { id: M_SNEHA, firstName: "Pooja", lastName: "Joshi", assignedTrainerId: T_SNEHA, deletedAt: null, createdAt: new Date() },
    { id: M_NONE, firstName: "Kiran", lastName: "Hegde", assignedTrainerId: null, deletedAt: null, createdAt: new Date() },
  ];
  db.workoutPlan = [
    { id: "cplanrahulmember000000001", title: "Arjun strength", isTemplate: false, memberId: M_RAHUL, trainerId: T_RAHUL, deletedAt: null, exercises: [] },
    { id: "cplansnehamember000000002", title: "Pooja fat loss", isTemplate: false, memberId: M_SNEHA, trainerId: T_SNEHA, deletedAt: null, exercises: [] },
    { id: "cplansnehatemplate0000003", title: "Sneha template", isTemplate: true, memberId: null, trainerId: T_SNEHA, deletedAt: null, exercises: [] },
    { id: "cplanrahultemplate0000004", title: "Rahul template", isTemplate: true, memberId: null, trainerId: T_RAHUL, deletedAt: null, exercises: [] },
  ];
  db.memberProgress = [
    { id: "cprogressrahul00000000001", memberId: M_RAHUL, weightKg: 80, recordedAt: new Date() },
    { id: "cprogresssneha00000000002", memberId: M_SNEHA, weightKg: 62, recordedAt: new Date() },
  ];
  db.workoutExercise = [];
  db.auditLog = [];
}

const login = (id: string, role: string) => getServerSession.mockResolvedValue({ user: { id, email: `${id}@x.in`, name: id, role } });
const asRahul = () => login("u-rahul", "TRAINER");

const url = (path: string) => `http://localhost:3000${path}`;
const get = (path: string) => new NextRequest(url(path));
const send = (method: string, path: string, body: unknown) =>
  new NextRequest(url(path), {
    method,
    headers: { "content-type": "application/json", origin: "http://localhost:3000", host: "localhost:3000", "x-forwarded-for": "10.9.9.9" },
    body: JSON.stringify(body),
  });
const ids = async (res: Response) => ((await res.json()).items as Row[]).map((r) => r.id).sort();

beforeEach(() => {
  reset();
  setRateLimitStore(new MemoryStore());
  getServerSession.mockReset();
});

// ── Pure scope helpers ─────────────────────────────────────────────────────
describe("lib/scope", () => {
  it("only TRAINER logins are scoped", () => {
    expect(scopeForRole("TRAINER", T_RAHUL)).toEqual({ kind: "trainer", trainerId: T_RAHUL });
    for (const r of ["SUPER_ADMIN", "GYM_MANAGER", "RECEPTION", "CONTENT_MANAGER"]) expect(scopeForRole(r, T_RAHUL)).toBe(ALL_SCOPE);
  });

  it("builds member/progress/workout filters", () => {
    const s = scopeForRole("TRAINER", T_RAHUL);
    expect(memberScopeWhere(s)).toEqual({ assignedTrainerId: T_RAHUL });
    expect(progressScopeWhere(s)).toEqual({ member: { assignedTrainerId: T_RAHUL } });
    expect(workoutScopeWhere(s)).toEqual({ OR: [{ isTemplate: true }, { member: { assignedTrainerId: T_RAHUL } }] });
    expect(memberScopeWhere(ALL_SCOPE)).toEqual({});
    expect(workoutScopeWhere(ALL_SCOPE)).toEqual({});
  });

  it("a trainer login without a trainer profile matches nothing (never everything)", () => {
    const s = scopeForRole("TRAINER", null);
    expect(memberScopeWhere(s)).toEqual({ assignedTrainerId: NO_TRAINER });
    expect(canAccessMember(s, { assignedTrainerId: null })).toBe(false);
  });

  it("edit rules: own members' plans and own templates only", () => {
    const s = scopeForRole("TRAINER", T_RAHUL);
    const own = { assignedTrainerId: T_RAHUL };
    const other = { assignedTrainerId: T_SNEHA };
    expect(canEditWorkout(s, { isTemplate: false, trainerId: T_SNEHA, member: own })).toBe(true);
    expect(canEditWorkout(s, { isTemplate: false, trainerId: T_RAHUL, member: other })).toBe(false);
    expect(canEditWorkout(s, { isTemplate: true, trainerId: T_RAHUL })).toBe(true);
    expect(canEditWorkout(s, { isTemplate: true, trainerId: T_SNEHA })).toBe(false);
    expect(canViewWorkout(s, { isTemplate: true, trainerId: T_SNEHA })).toBe(true);
    expect(canEditWorkout(ALL_SCOPE, { isTemplate: true, trainerId: T_SNEHA })).toBe(true);
    expect(effectiveTrainerId(s, T_SNEHA)).toBe(T_RAHUL);
    expect(effectiveTrainerId(ALL_SCOPE, T_SNEHA)).toBe(T_SNEHA);
  });
});

// ── API routes ─────────────────────────────────────────────────────────────
describe("trainer scoping — members API", () => {
  it("trainer lists only their assigned members", async () => {
    asRahul();
    const res = await listMembers(get("/api/members"), { params: {} });
    expect(res.status).toBe(200);
    expect(await ids(res)).toEqual([M_RAHUL]);
  });

  it("manager and reception still see every member", async () => {
    for (const role of ["GYM_MANAGER", "RECEPTION", "SUPER_ADMIN"]) {
      login("u-manager", role);
      const res = await listMembers(get("/api/members"), { params: {} });
      expect(await ids(res)).toEqual([M_RAHUL, M_SNEHA, M_NONE].sort());
    }
  });

  it("trainer gets 404 for another trainer's (or an unassigned) member", async () => {
    asRahul();
    expect((await getMember(get(`/api/members/${M_RAHUL}`), { params: { id: M_RAHUL } })).status).toBe(200);
    expect((await getMember(get(`/api/members/${M_SNEHA}`), { params: { id: M_SNEHA } })).status).toBe(404);
    expect((await getMember(get(`/api/members/${M_NONE}`), { params: { id: M_NONE } })).status).toBe(404);
  });

  it("trainer login with no trainer profile sees no members", async () => {
    login("u-orphan", "TRAINER");
    const res = await listMembers(get("/api/members"), { params: {} });
    expect(await ids(res)).toEqual([]);
  });
});

describe("trainer scoping — workouts API", () => {
  it("lists templates + own members' plans, not other trainers' member plans", async () => {
    asRahul();
    const res = await listWorkouts(get("/api/workouts"), { params: {} });
    expect(await ids(res)).toEqual(["cplanrahulmember000000001", "cplanrahultemplate0000004", "cplansnehatemplate0000003"].sort());
  });

  it("detail of another trainer's member plan is 404", async () => {
    asRahul();
    const id = "cplansnehamember000000002";
    expect((await getWorkout(get(`/api/workouts/${id}`), { params: { id } })).status).toBe(404);
    const own = "cplanrahulmember000000001";
    expect((await getWorkout(get(`/api/workouts/${own}`), { params: { id: own } })).status).toBe(200);
  });

  it("cannot edit or delete another trainer's template (403) or member plan (404)", async () => {
    asRahul();
    const tpl = "cplansnehatemplate0000003";
    expect((await patchWorkout(send("PATCH", `/api/workouts/${tpl}`, { title: "Mine now" }), { params: { id: tpl } })).status).toBe(403);
    expect((await deleteWorkout(send("DELETE", `/api/workouts/${tpl}`, {}), { params: { id: tpl } })).status).toBe(403);
    const plan = "cplansnehamember000000002";
    expect((await patchWorkout(send("PATCH", `/api/workouts/${plan}`, { title: "Taken over plan" }), { params: { id: plan } })).status).toBe(404);
  });

  it("can edit own member's plan but not move it to someone else's member", async () => {
    asRahul();
    const id = "cplanrahulmember000000001";
    expect((await patchWorkout(send("PATCH", `/api/workouts/${id}`, { title: "Arjun strength v2" }), { params: { id } })).status).toBe(200);
    expect((await patchWorkout(send("PATCH", `/api/workouts/${id}`, { memberId: M_SNEHA }), { params: { id } })).status).toBe(422);
  });

  it("cannot create a plan for, or assign a template to, another trainer's member", async () => {
    asRahul();
    const create = await createWorkout(send("POST", "/api/workouts", { title: "Sneaky", memberId: M_SNEHA, exercises: [] }), { params: {} });
    expect(create.status).toBe(422);
    const tpl = "cplansnehatemplate0000003";
    const assign = await assignWorkout(send("POST", `/api/workouts/${tpl}/assign`, { memberId: M_SNEHA }), { params: { id: tpl } });
    expect(assign.status).toBe(422);
  });

  it("assigning a shared template to own member authors the copy as the trainer", async () => {
    asRahul();
    const tpl = "cplansnehatemplate0000003";
    const res = await assignWorkout(send("POST", `/api/workouts/${tpl}/assign`, { memberId: M_RAHUL, trainerId: T_SNEHA }), { params: { id: tpl } });
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.memberId).toBe(M_RAHUL);
    expect(body.trainerId).toBe(T_RAHUL);
  });
});

describe("trainer scoping — progress API", () => {
  it("progress feed only includes own members", async () => {
    asRahul();
    const res = await listProgress(get("/api/progress"), { params: {} });
    expect(await ids(res)).toEqual(["cprogressrahul00000000001"]);
  });

  it("member progress history and logging are 404 for other trainers' members", async () => {
    asRahul();
    expect((await memberProgress(get(`/api/members/${M_SNEHA}/progress`), { params: { id: M_SNEHA } })).status).toBe(404);
    expect((await addMemberProgress(send("POST", `/api/members/${M_SNEHA}/progress`, { weightKg: 60 }), { params: { id: M_SNEHA } })).status).toBe(404);
    expect((await memberProgress(get(`/api/members/${M_RAHUL}/progress`), { params: { id: M_RAHUL } })).status).toBe(200);
  });

  it("cannot edit another trainer's member's progress entry", async () => {
    asRahul();
    const other = "cprogresssneha00000000002";
    expect((await patchProgress(send("PATCH", `/api/progress/${other}`, { weightKg: 61 }), { params: { id: other } })).status).toBe(404);
    const own = "cprogressrahul00000000001";
    expect((await patchProgress(send("PATCH", `/api/progress/${own}`, { weightKg: 79.5 }), { params: { id: own } })).status).toBe(200);
  });
});
