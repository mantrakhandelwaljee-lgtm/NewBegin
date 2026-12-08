import TripView from "./TripView";

export default async function TripPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  return <TripView code={code.toUpperCase()} />;
}
