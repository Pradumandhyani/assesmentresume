import { ResultDetail } from '@/features/results/result-detail';

export default async function ResultPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <ResultDetail attemptId={id} />;
}
