import { useParams, useSearchParams } from "react-router-dom";
import { PublicViewer } from "@/features/share/PublicViewer";

export function PublicMapPage() {
  const { token = "" } = useParams();
  const [params] = useSearchParams();
  return <PublicViewer token={token} embed={params.get("embed") === "1"} />;
}
