#!/bin/bash

echo "🎯 Project Pretzel - Quick Setup for Railway"
echo "============================================="
echo ""

# Colors
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m' # No Color

# Check if we're in the right directory
if [ ! -f "app/main.py" ]; then
    echo -e "${RED}❌ Error: Must run from project root (where app/ directory is)${NC}"
    exit 1
fi

echo "Step 1: Cleaning up GitHub Pages..."
if [ -f ".github/workflows/pages.yml" ]; then
    rm .github/workflows/pages.yml
    echo -e "${GREEN}✓ Removed GitHub Pages workflow${NC}"
fi

echo ""
echo "Step 2: Removing Next.js API routes..."
if [ -d "frontend/app/api" ]; then
    rm -rf frontend/app/api
    echo -e "${GREEN}✓ Removed frontend/app/api${NC}"
fi

if [ -d "frontend/app/_api_disabled" ]; then
    rm -rf frontend/app/_api_disabled
    echo -e "${GREEN}✓ Removed frontend/app/_api_disabled${NC}"
fi

echo ""
echo "Step 3: Making build script executable..."
if [ -f "build.sh" ]; then
    chmod +x build.sh
    echo -e "${GREEN}✓ build.sh is executable${NC}"
else
    echo -e "${YELLOW}⚠ build.sh not found - make sure you copied it to project root${NC}"
fi

echo ""
echo "Step 4: Testing frontend build..."
if [ ! -d "frontend" ]; then
    echo -e "${RED}❌ frontend directory not found${NC}"
    exit 1
fi

cd frontend
echo "Installing dependencies..."
npm install

echo "Building frontend..."
npm run build

if [ -d "out" ]; then
    echo -e "${GREEN}✓ Frontend build successful!${NC}"
    echo "  Files in: frontend/out/"
else
    echo -e "${RED}❌ Frontend build failed - no 'out' directory created${NC}"
    exit 1
fi

cd ..

echo ""
echo "Step 5: Generating JWT secret..."
JWT_SECRET=$(openssl rand -hex 32)
echo -e "${GREEN}✓ Generated JWT secret${NC}"
echo ""
echo "Copy this secret to Railway:"
echo -e "${YELLOW}$JWT_SECRET${NC}"
echo ""
echo "(You'll need this when setting up Railway variables)"

echo ""
echo "============================================="
echo -e "${GREEN}✅ Setup complete!${NC}"
echo ""
echo "Next steps:"
echo "1. Install Railway CLI:  npm install -g @railway/cli"
echo "2. Login to Railway:     railway login"
echo "3. Initialize project:   railway init"
echo "4. Set environment vars: railway variables set JWT_SECRET=$JWT_SECRET"
echo "5. Deploy:               railway up"
echo ""
echo "See DEPLOYMENT.md for detailed instructions"