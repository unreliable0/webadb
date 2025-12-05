import { BrowserRouter as Router, Routes, Route, Link } from 'react-router-dom';
import { Home } from './ui/pages/Home';
import { DeviceManager } from './ui/pages/DeviceManager';

function App() {
  return (
    <Router>
      <div className="min-h-screen bg-gray-50">
        <nav className="bg-white shadow-sm">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="flex justify-between h-16">
              <div className="flex space-x-8">
                <Link
                  to="/"
                  className="inline-flex items-center px-1 pt-1 text-sm font-medium text-gray-900 hover:text-gray-700"
                >
                  Home
                </Link>
                <Link
                  to="/devices"
                  className="inline-flex items-center px-1 pt-1 text-sm font-medium text-gray-900 hover:text-gray-700"
                >
                  Devices
                </Link>
              </div>
            </div>
          </div>
        </nav>

        <main className="max-w-7xl mx-auto py-6 sm:px-6 lg:px-8">
          <Routes>
            <Route path="/" element={<Home />} />
            <Route path="/devices" element={<DeviceManager />} />
          </Routes>
        </main>
      </div>
    </Router>
  );
}

export default App;
