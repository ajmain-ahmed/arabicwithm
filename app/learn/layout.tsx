import {redirect} from 'next/navigation'
import {isAdminUser} from '@/app/actions/auth'
import {isLearnAvailable} from '@/app/lib/learnAvailability'

export default async function LearnLayout({children}: {children: React.ReactNode}) {
  // Gate this route tree only: standalone Word Search/Memory share learning APIs.
  if (!isLearnAvailable(await isAdminUser())) redirect('/')
  return children
}
