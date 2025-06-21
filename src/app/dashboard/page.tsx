import { redirect } from 'next/navigation';

export default function DashboardPage() {
    // The main dashboard could have some stats in the future.
    // For now, let's redirect to the main feature, the wine list.
    redirect('/dashboard/wines');
}
