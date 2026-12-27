import ExperimentsLink from "@/components/ExperimentsLink";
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

const PHOTO_SIZES = "(max-width: 640px) 110vw, (max-aspect-ratio: 5/4) 40vw, 24vw";

function WebTile({ shift = 0, className = "" }: { shift?: number; className?: string }) {
  return (
    <div
      aria-hidden
      className={`tile web ${className}`}
      style={{ "--shift": shift } as React.CSSProperties}
    >
      <WebGlow />
    </div>
  );
}

export default function Home() {
  return (
    <main className="collage">
      <SocialTile />
      <WebTile shift={13} />
      <ToolsTile />

      <WebTile shift={-48} />

      <ExperimentsLink href={links.experiments} />

      <HireTile href={links.hireMe} />
      <WebTile shift={48} className="last-on-portrait" />
      <PortraitTile sizes={PHOTO_SIZES} />
      <WebTile shift={21} className="beside" />

      <GymTile sizes={PHOTO_SIZES} />

      <WebTile />

      <ProductsTile />

      <WebWave />
      <ChromeName />
    </main>
  );
}
