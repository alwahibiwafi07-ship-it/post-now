import { Navigate, Route, Routes } from 'react-router-dom'
import Layout from './components/Layout'
import Dashboard from './pages/Dashboard'
import Compose from './pages/Compose'
import Posts from './pages/Posts'
import Calendar from './pages/Calendar'
import Accounts from './pages/Accounts'
import Profiles from './pages/Profiles'
import Analytics from './pages/Analytics'
import Inbox from './pages/Inbox'
import SettingsPage from './pages/Settings'
import Connect from './pages/Connect'

export default function App() {
    return (
        <Routes>
            <Route element={<Layout />}>
                <Route index element={<Dashboard />} />
                <Route path="compose" element={<Compose />} />
                <Route path="compose/:id" element={<Compose />} />
                <Route path="posts" element={<Posts />} />
                <Route path="calendar" element={<Calendar />} />
                <Route path="accounts" element={<Accounts />} />
                <Route path="profiles" element={<Profiles />} />
                <Route path="analytics" element={<Analytics />} />
                <Route path="inbox" element={<Inbox />} />
                <Route path="settings" element={<SettingsPage />} />
                <Route path="connect" element={<Connect />} />
                <Route path="*" element={<Navigate to="/" replace />} />
            </Route>
        </Routes>
    )
}
