import { DESIGN_ROWS } from "@/lib/designs";
import DesignRail from "./DesignRail";

export default function DesignRows() {
  return DESIGN_ROWS.map(({ title, designs }) => (
    <section key={title} className="design-row">
      <h2>{title}</h2>
      <DesignRail designs={designs} label={title} wheel={false} cloth />
    </section>
  ));
}
