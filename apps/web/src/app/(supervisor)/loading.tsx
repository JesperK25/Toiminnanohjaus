import { PageLoading } from '@/components/ui/PageLoading';

// Fallback for the whole signed-in area. Each page also wraps its own data loading in
// <Suspense>, so navigating between pages shows this placeholder straight away.
export default function Loading() {
  return <PageLoading />;
}
