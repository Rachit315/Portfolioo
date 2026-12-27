import ExperimentsLink from "@/components/ExperimentsLink";
import Contained from "@/components/Contained";
import ChromeName from "@/components/ChromeName";
import GymTile from "@/components/GymTile";
import HireTile from "@/components/HireTile";
import PortraitTile from "@/components/PortraitTile";
import ProductsTile from "@/components/ProductsTile";
import SocialTile from "@/components/SocialTile";
import ToolsTile from "@/components/ToolsTile";
import WebGlow from "@/components/WebGlow";
import WebWave from "@/components/WebWave";
import { links } from "@/lib/links";

/** Keeps its place in the grid if it breaks. */
function Tile({ children }: { children: React.ReactNode }) {
  return <Contained fallback={<div className="tile" />}>{children}</Contained>;
}

const PHOTO_SIZES = "(max-width: 640px) 110vw, (max-aspect-ratio: 5/4) 40vw, 24vw";

function WebTile({ shift = 0, className = "" }: { shift?: number; className?: string }) {
  return (
    <div
      aria-hidden
      className={`tile web ${className}`}
      style={{ "--shift": shift } as React.CSSProperties}
    >
      <Contained>
        <WebGlow />
      </Contained>
    </div>
  );
}

export default function Home() {
  return (
    <main className="collage">
      <Tile>
        <SocialTile />
      </Tile>
      <WebTile shift={13} />
      <Tile>
        <ToolsTile />
      </Tile>

      <WebTile shift={-48} />

      <Tile>
        <ExperimentsLink href={links.experiments} />
      </Tile>

      <Tile>
        <HireTile href={links.hireMe} />
      </Tile>
      <WebTile shift={48} className="last-on-portrait" />
      <Tile>
        <PortraitTile sizes={PHOTO_SIZES} />
      </Tile>
      <WebTile shift={21} className="beside" />

      <Tile>
        <GymTile sizes={PHOTO_SIZES} />
      </Tile>

      <WebTile />

      <Tile>
        <ProductsTile />
      </Tile>

      <Contained>
        <WebWave />
      </Contained>
      <ChromeName />
    </main>
  );
}
