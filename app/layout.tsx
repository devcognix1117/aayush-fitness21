import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Aayush Fitness Centre", template: "%s · Aayush Fitness Centre" },
  description: "Strength, cardio and personal training. Book a free trial at Aayush Fitness Centre.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-IN">
      <body className="min-h-screen bg-brand-black font-sans text-brand-white">{children}</body>
    </html>
  );
}
