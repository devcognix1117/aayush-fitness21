import Link from "next/link";

export default function SiteHeader() {
  return (
    <header className="mb-16 flex flex-wrap items-center justify-between gap-4">
      <Link href="/" className="text-xl font-extrabold tracking-tight">
        AAYUSH<span className="text-brand-orange">.</span> <span className="font-medium text-brand-grey">Fitness Centre</span>
      </Link>
      <nav className="flex items-center gap-5 text-sm text-brand-grey">
        <Link href="/blog" className="hover:text-brand-white">Blog</Link>
        <Link href="/gallery" className="hover:text-brand-white">Gallery</Link>
        <Link href="/login" className="hover:text-brand-white">Staff login</Link>
      </nav>
    </header>
  );
}
