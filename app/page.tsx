import { isDemo } from "@/lib/demo/visitor";
import { Stage } from "./components/Stage";

export default function Page() {
  // Demo mode is fixed per deployment (POCKET_DEMO), so the page knows it
  // before the first status call and the demo notice never pops in late.
  return <Stage demo={isDemo()} />;
}
