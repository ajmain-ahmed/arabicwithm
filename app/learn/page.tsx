import {isAdminUser} from '@/app/actions/auth'
import {isLearnAvailable} from '@/app/lib/learnAvailability'
import {redirect} from 'next/navigation'
import PracticeLaunchers from './PracticeLaunchers'
export const dynamic = 'force-dynamic'
export const metadata = {
  title: 'Learn Arabic',
  robots: {index:false,follow:false},
  description: 'Practise Arabic with Memory flashcards and vocabulary word searches.',
  alternates: { canonical: '/learn' },
}
export default async function LearnPage(){if(!isLearnAvailable(await isAdminUser()))redirect('/');return <PracticeLaunchers/>}
