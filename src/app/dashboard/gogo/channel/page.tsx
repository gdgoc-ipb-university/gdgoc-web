import type { Metadata } from "next";
import { GogoChannels } from "@/components/dashboard/gogo/channels";

export const metadata: Metadata = { title: "Channel Gogo" };

export default function Page() { return <GogoChannels />; }
