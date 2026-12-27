import type { Metadata } from "next";
import ExperimentsPage from "@/components/ExperimentsPage";
import Contained from "@/components/Contained";
import WebGlow from "@/components/WebGlow";
import WebWave from "@/components/WebWave";
import "../work/work.css"; // shares its units, backdrop and back link
import "./experiments.css";

export const metadata: Metadata = {
  title: "Experiments | Rachit",
  description: "Experiments by Rachit.",
};

export default function Experiments() {
  return (
    <main className="work">
      <div className="work-web web" aria-hidden>
        <Contained>
          <WebGlow />
          <WebWave />
        </Contained>
      </div>
      <ExperimentsPage />
    </main>
  );
}
