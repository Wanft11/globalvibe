import type { Metadata } from 'next';
import './globals.css';
import './workspace.css';

export const metadata: Metadata = {
  title: 'GlobalVibe — Go global. Feel local.',
  description: '面向跨境品牌的多语种卖点重构、跨文化避坑与海外社媒物料 AI 工作台。',
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="zh-Hans">
      <body>{children}</body>
    </html>
  );
}
