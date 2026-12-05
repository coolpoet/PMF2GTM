import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "고객 인터뷰 연습·가상 설문 | PMF2GTM",
  description: "AI 페르소나와 고객 인터뷰를 연습하고, 실제 인터뷰에 쓸 질문을 다듬습니다.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ko">
      <body>{children}</body>
    </html>
  );
}
