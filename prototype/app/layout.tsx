import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Haobot 号码租赁后台",
  description: "号码池、套餐与租赁业务管理原型",
  icons: {
    icon: "/favicon.svg",
    shortcut: "/favicon.svg",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="zh-CN">
      <body>{children}</body>
    </html>
  );
}
