import Contained from "@/components/Contained";
import WebGlow from "@/components/WebGlow";
import WebWave from "@/components/WebWave";
import WorkStage from "@/components/work/WorkStage";
import "./work.css";

export default function WorkLayout({ children }: { children: React.ReactNode }) {
  return (
    <main className="work">
      <div className="work-web web" aria-hidden>
        <Contained>
          <WebGlow />
          <WebWave />
        </Contained>
      </div>
      {/* The stage draws every page here; the routes supply headings and metadata. */}
      {children}
      <WorkStage />
    </main>
  );
}
