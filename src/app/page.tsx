import type { Metadata } from 'next';
import Scanner from './scanner';

export const metadata: Metadata = {
  title: 'Сканер — Тест сканера',
  description: 'Проверка подключения и считывания штрихкодов сканером DBS-3208.',
};

export default function Home() {
  return <Scanner />;
}
