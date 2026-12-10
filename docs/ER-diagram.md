# Aayush Fitness Centre — ER diagram (v0.3)

Source of truth: `prisma/schema.prisma`. Money columns are integer **paise**. `deletedAt` = soft delete.

```mermaid
erDiagram
    Staff ||--o| AdminUser : "has login"
    Staff ||--o| Trainer : "is trainer"
    Staff ||--o{ Enquiry : "assigned"
    Staff ||--o{ FollowUp : "assigned"
    Staff ||--o{ BlogPost : "authors"
    Staff ||--o{ Notification : "receives"

    AdminUser ||--o{ AuditLog : "acts"
    AdminUser ||--o{ EnquiryNote : "writes"
    AdminUser ||--o{ MemberSubscription : "creates"
    AdminUser ||--o{ Payment : "records"
    AdminUser ||--o{ Attendance : "records"
    AdminUser ||--o{ MemberProgress : "records"
    AdminUser ||--o{ PasswordResetToken : "resets with"

    Trainer ||--o{ Member : "coaches"
    Trainer ||--o{ WorkoutPlan : "designs"
    Trainer ||--o{ TrialBooking : "runs"

    Member ||--o{ MemberSubscription : "holds"
    Member ||--o{ Payment : "pays"
    Member ||--o{ Attendance : "checks in"
    Member ||--o{ MemberProgress : "tracks"
    Member ||--o{ WorkoutPlan : "follows"
    Member ||--o{ Testimonial : "gives"
    Member ||--o{ Notification : "receives"
    Member |o--o| Enquiry : "converted from"

    MembershipPlan ||--o{ MemberSubscription : "sold as"
    MemberSubscription ||--o{ Payment : "paid by"
    MemberSubscription ||--o{ Notification : "reminds"
    MemberSubscription |o--o| MemberSubscription : "renewed from"

    Enquiry ||--o{ EnquiryNote : "timeline"
    Enquiry ||--o{ FollowUp : "follow-ups"
    Enquiry ||--o{ TrialBooking : "trials"

    WorkoutPlan ||--o{ WorkoutExercise : "contains"

    Staff {
        string id PK
        string fullName
        string phone UK
        string email UK
        Role role
        boolean isActive
        datetime deletedAt
    }
    AdminUser {
        string id PK
        string email UK
        string passwordHash "bcrypt"
        string staffId FK,UK
        int failedLoginCount
        datetime lockedUntil
        datetime lastLoginAt
        datetime deletedAt
    }
    Trainer {
        string id PK
        string staffId FK,UK
        string fullName
        string slug UK
        string[] specializations
        int experienceYears
        boolean isActive
        datetime deletedAt
    }
    Member {
        string id PK
        string memberCode UK
        string firstName
        string lastName
        string phone UK
        string email
        Gender gender
        date dateOfBirth
        string medicalNotes
        string assignedTrainerId FK
        datetime joinDate
        datetime deletedAt
    }
    MembershipPlan {
        string id PK
        string name
        string slug UK
        int pricePaise
        int durationDays
        boolean isPersonalTraining
        boolean isActive
        datetime deletedAt
    }
    MemberSubscription {
        string id PK
        string memberId FK
        string planId FK
        SubscriptionStatus status
        datetime startDate
        datetime endDate
        int pricePaise "snapshot"
        int discountPaise
        string renewedFromId FK,UK
        string createdById FK
    }
    Payment {
        string id PK
        string receiptNo UK
        string memberId FK
        string subscriptionId FK
        int amountPaise
        PaymentMethod method
        PaymentStatus status
        string referenceNo
        string razorpayOrderId UK
        string razorpayPaymentId UK
        datetime paidAt
        string recordedById FK
    }
    Attendance {
        string id PK
        string memberId FK
        datetime checkInAt
        datetime checkOutAt
        AttendanceMethod method
        string recordedById FK
    }
    Enquiry {
        string id PK
        string name
        string phone
        string email
        LeadSource source
        LeadStatus status
        string notes
        string assignedStaffId FK
        string convertedMemberId FK,UK
        string ipHash
        datetime deletedAt
    }
    EnquiryNote {
        string id PK
        string enquiryId FK
        string authorId FK
        string body
    }
    FollowUp {
        string id PK
        string enquiryId FK
        string assignedStaffId FK
        datetime dueAt
        datetime completedAt
        string outcome
    }
    TrialBooking {
        string id PK
        string enquiryId FK
        string name
        string phone
        date preferredDate
        string preferredSlot
        TrialStatus status
        string trainerId FK
    }
    FitnessProgramme {
        string id PK
        string title
        string slug UK
        boolean isPublished
        datetime deletedAt
    }
    WorkoutPlan {
        string id PK
        string title
        string memberId FK
        string trainerId FK
        boolean isTemplate
        datetime deletedAt
    }
    WorkoutExercise {
        string id PK
        string workoutPlanId FK
        string dayLabel
        string name
        int sets
        string reps
        decimal weightKg
    }
    MemberProgress {
        string id PK
        string memberId FK
        datetime recordedAt
        decimal weightKg
        decimal bodyFatPct
        string recordedById FK
    }
    Testimonial {
        string id PK
        string memberId FK
        string authorName
        string content
        boolean consentGiven
        datetime consentAt
        boolean isApproved
        datetime approvedAt
        boolean isPublished
        datetime deletedAt
    }
    GalleryItem {
        string id PK
        string imageUrl
        string altText
        string category
        boolean isPublished
        datetime deletedAt
    }
    BlogPost {
        string id PK
        string slug UK
        string title
        ContentStatus status
        string authorId FK
        datetime publishedAt
        datetime deletedAt
    }
    Notification {
        string id PK
        NotificationType type
        NotificationChannel channel
        NotificationStatus status
        string link "wa.me"
        string dedupeKey UK
        string memberId FK
        string staffId FK
        string subscriptionId FK
    }
    ContactMessage {
        string id PK
        string name
        string email
        string message
        boolean isRead
        datetime deletedAt
    }
    PasswordResetToken {
        string id PK
        string adminUserId FK
        string tokenHash UK "sha256 of emailed token"
        datetime expiresAt "now + 30 min"
        datetime usedAt "single use"
        string ipHash
    }

    RateLimit {
        string key PK "salted sha256 of bucket:ip/email"
        int count
        datetime resetAt
    }

    AuditLog {
        string id PK
        string actorId FK
        string action
        string entityType
        string entityId
        json metadata
        string ipAddress
        datetime createdAt
    }
```

## Key rules
- **Current membership** = `MemberSubscription.status = ACTIVE AND startDate <= now <= endDate`. Early renewals create a new ACTIVE row starting the day after the current one ends (`renewedFromId` chain).
- **Suspend/resume**: suspension sets `SUSPENDED`; resuming extends `endDate` (and any queued renewals) by the frozen days.
- **Price snapshot**: `MemberSubscription.pricePaise` is copied from the plan at purchase, so plan price changes never alter history.
- **Testimonials** may only be published when `consentGiven = true` with `consentAt` recorded.
- **AuditLog** is append-only.
