import { useParams } from "react-router-dom";
import { PublicViewer } from "@/features/share/PublicViewer";

export function PublicMapPage() {
  const { token = "" } = useParams();
  return <PublicViewer token={token} />;
}
