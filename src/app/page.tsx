import manifest from '@/server/manifest';
export default function Home() {
  return (
    <main>
      <h1>{manifest.name}</h1>
    </main>
  );
}
