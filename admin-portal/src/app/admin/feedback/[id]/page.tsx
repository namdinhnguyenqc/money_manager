import FeedbackDetailClient from "./FeedbackDetailClient";

export default async function AdminFeedbackDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <FeedbackDetailClient reportId={id} />;
}
