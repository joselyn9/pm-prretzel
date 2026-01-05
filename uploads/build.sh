Build · SH
Copy

#!/bin/bash
set -e

echo "🚀 Building Project Pretzel..."
echo ""

# Check if frontend directory exists
if [ ! -d "frontend" ]; then
    echo "❌ Error: frontend directory not found"
    exit 1
fi

echo "📦 Installing frontend dependencies..."
cd frontend
npm ci

echo ""
echo "🏗️  Building frontend..."
npm run build

# Check if build succeeded
if [ ! -d "out" ]; then
    echo "❌ Error: Frontend build failed - 'out' directory not created"
    exit 1
fi

echo ""
echo "✅ Build complete!"
echo "   Frontend build: frontend/out/"
echo ""
echo "🚀 Ready to deploy!"










