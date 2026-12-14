import { useState } from "react";
import type { TrackMarker } from "./types";
import { markerTime } from "./markers";

export default function MarkerSelect({ label, markers, onSelect, deferOptions = false }: {
  label: string;
  markers: TrackMarker[];
  onSelect: (time: number) => void;
  deferOptions?: boolean;
}) {
  const [active, setActive] = useState(false);
  if (!markers.length) return null;
  return <select className="marker-select" aria-label={label} value=""
    onFocus={deferOptions ? () => setActive(true) : undefined}
    onPointerDown={deferOptions ? () => setActive(true) : undefined}
    onBlur={deferOptions ? () => setActive(false) : undefined}
    onChange={event => {
      const marker = markers.find(marker => marker.id === event.target.value);
      if (marker) onSelect(marker.time);
    }}>
    <option value="">마커 선택</option>
    {(!deferOptions || active) && markers.map(marker => <option key={marker.id} value={marker.id}>{markerTime(marker.time)}{marker.title ? ` · ${marker.title}` : ""}</option>)}
  </select>;
}
