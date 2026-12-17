import { StudentResultDetail } from '@/features/results/student-result-detail';

export default async function ResultPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <StudentResultDetail attemptId={id} />;
}
