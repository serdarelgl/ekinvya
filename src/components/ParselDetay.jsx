import { useEffect } from "react";

// Keep the established parcel detail experience (map, satellite, weather and AI)
// while passing the selected inventory row into its existing detail controller.
export default function ParselDetay({ parcel }) {
  useEffect(() => {
    if (parcel) window.openParcelDetail?.(parcel);
  }, [parcel]);

  return <span className="sr-only" role="status">{parcel?.name || "Parsel"} ayrıntıları açılıyor.</span>;
}
