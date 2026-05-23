#!/bin/bash
echo "========================================="
echo "  Contract Management System"
echo "  Hosho Digital - Screening Exercise"
echo "========================================="
echo ""
echo "Installing dependencies..."
pip install -r requirements.txt --quiet
echo "Starting server at http://localhost:8000"
echo "Press Ctrl+C to stop."
echo ""
python main.py
