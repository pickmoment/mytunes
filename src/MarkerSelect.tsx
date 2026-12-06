import type { TrackMarker } from "./types";
import { markerTime } from "./markers";

export default function MarkerSelect({ label, markers, onSelect }: {
  label: string;
  markers: TrackMarker[];
  onSelect: (time: number) => void;
}) {
  if (!markers.length) return null;
  return <select className="marker-select" aria-label={label} value="" onChange={event => {
    const marker = markers.find(marker => marker.id === event.target.value);
    if (marker) onSelect(marker.time);
  }}>
    <option value="">마커 선택</option>
    {markers.map(marker => <option key={marker.id} value={marker.id}>{markerTime(marker.time)}{marker.title ? ` · ${marker.title}` : ""}</option>)}
  </select>;
}
