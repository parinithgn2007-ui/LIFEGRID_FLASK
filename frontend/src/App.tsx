/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */
import React from 'react';
import { AppProvider, useApp } from './context/AppContext';
import { LandingPage } from './pages/LandingPage';
import { AuthPage } from './pages/AuthPage';
import { CitizenDashboard } from './pages/CitizenDashboard';
import { VolunteerDashboard } from './pages/VolunteerDashboard';
import { AdminCommandCentre } from './pages/AdminCommandCentre';
import { IncidentsPage } from './pages/IncidentsPage';
import { IncidentMapPage } from './pages/IncidentMapPage';
import { AiIntelligencePage } from './pages/AiIntelligencePage';
import { ReliefGapRadarPage } from './pages/ReliefGapRadarPage';
import { CoordinationPage } from './pages/CoordinationPage';
import { NotificationsPage } from './pages/NotificationsPage';
import { ProfileSettingsPage } from './pages/ProfileSettingsPage';

const PageRouter: React.FC = () => {
  const { page } = useApp();

  switch (page) {
    case 'landing':
      return <LandingPage />;
    case 'auth':
      return <AuthPage />;
    case 'citizen':
      return <CitizenDashboard />;
    case 'volunteer':
      return <VolunteerDashboard />;
    case 'admin':
      return <AdminCommandCentre />;
    case 'incidents':
      return <IncidentsPage />;
    case 'map':
      return <IncidentMapPage />;
    case 'ai':
      return <AiIntelligencePage />;
    case 'radar':
      return <ReliefGapRadarPage />;
    case 'coordination':
      return <CoordinationPage />;
    case 'notifications':
      return <NotificationsPage />;
    case 'profile':
      return <ProfileSettingsPage />;
    default:
      return <LandingPage />;
  }
};

export default function App() {
  return (
    <AppProvider>
      <PageRouter />
    </AppProvider>
  );
}
