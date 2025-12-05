export function Home() {
  return (
    <div className="px-4 py-6 sm:px-0">
      <div className="border-4 border-dashed border-gray-200 rounded-lg p-8">
        <h1 className="text-3xl font-bold text-gray-900 mb-4">
          ADB Web Interface
        </h1>
        <p className="text-gray-600 mb-4">
          A web-based Android Debug Bridge (ADB) client built with React, TypeScript, and Vite.
        </p>
        <div className="mt-6">
          <h2 className="text-xl font-semibold text-gray-800 mb-2">Features</h2>
          <ul className="list-disc list-inside text-gray-600 space-y-1">
            <li>Pure TypeScript ADB protocol implementation</li>
            <li>WebCrypto-based RSA authentication</li>
            <li>Stateful session management with channel support</li>
            <li>Modern React UI with Tailwind CSS</li>
          </ul>
        </div>
      </div>
    </div>
  );
}
