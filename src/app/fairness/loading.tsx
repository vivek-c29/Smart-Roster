// Shown instantly while this page loads its data (Next.js wraps the page in <Suspense> with this as the fallback).
import { PageSkeleton } from "@/components/Skeleton";

export default function Loading() {
  return <PageSkeleton stats={4} body="table" />;
}
