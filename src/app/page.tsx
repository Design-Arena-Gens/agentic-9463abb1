import AgentDashboard from "@/components/AgentDashboard";

export default function Home() {
  return (
    <main className="min-h-screen bg-[conic-gradient(at_top,_#f7f8ff,_#eef1ff,_#ffffff)] px-12 py-12 font-sans">
      <div className="mx-auto max-w-6xl">
        <AgentDashboard />
      </div>
    </main>
  );
}
