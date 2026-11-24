import { GogoFrame } from "@/components/dashboard/gogo/frame";

export default function GogoLayout({ children }: { children: React.ReactNode }) {
  return <GogoFrame>{children}</GogoFrame>;
}
