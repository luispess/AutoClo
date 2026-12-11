import { Routes, Route } from 'react-router-dom';
import Layout from './components/Layout.jsx';
import { ConnectionProvider } from './components/ConnectionContext.jsx';
import Connection from './pages/Connection.jsx';
import Agents from './pages/Agents.jsx';
import AgentDetail from './pages/AgentDetail.jsx';
import Skills from './pages/Skills.jsx';
import Projects from './pages/Projects.jsx';
import ProjectDetail from './pages/ProjectDetail.jsx';
import TaskDetail from './pages/TaskDetail.jsx';
import Devices from './pages/Devices.jsx';
import Storage from './pages/Storage.jsx';
import Drive from './pages/Drive.jsx';

export default function App() {
  return (
    <ConnectionProvider>
      <Routes>
        <Route element={<Layout />}>
          <Route path="/" element={<Connection />} />
          <Route path="/agents" element={<Agents />} />
          <Route path="/agents/:id" element={<AgentDetail />} />
          <Route path="/skills" element={<Skills />} />
          <Route path="/projects" element={<Projects />} />
          <Route path="/projects/:id" element={<ProjectDetail />} />
          <Route path="/tasks/:id" element={<TaskDetail />} />
          <Route path="/devices" element={<Devices />} />
          <Route path="/storage" element={<Storage />} />
          <Route path="/drive" element={<Drive />} />
        </Route>
      </Routes>
    </ConnectionProvider>
  );
}
