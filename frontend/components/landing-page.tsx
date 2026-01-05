"use client";

import { useRouter } from "next/navigation";

export default function LandingPage() {
    const router = useRouter();

    const handleClick = () => {
        console.log("Button clicked!");
        console.log("Router:", router);
        try {
            router.push('/login');
            console.log("Navigation initiated to /login");
        } catch (error) {
            console.error("Navigation error:", error);
        }
    };

    return (
        <div style={{
            minHeight: '100vh',
            background: 'linear-gradient(135deg, #2d5f5d 0%, #1a3a38 100%)',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '20px',
            fontFamily: 'system-ui, -apple-system, sans-serif'
        }}>
            <div style={{
                textAlign: 'center',
                color: 'white',
                maxWidth: '600px'
            }}>
                <h1 style={{
                    fontSize: '48px',
                    marginBottom: '20px',
                    fontWeight: 'bold'
                }}>
                    Project Pretzel
                </h1>
                
                <p style={{
                    fontSize: '20px',
                    marginBottom: '40px',
                    color: 'rgba(255, 255, 255, 0.8)'
                }}>
                    Build Projects, Not Chaos
                </p>

                <button
                    onClick={handleClick}
                    style={{
                        padding: '16px 32px',
                        fontSize: '16px',
                        fontWeight: 'bold',
                        background: 'linear-gradient(to right, #FFC857, #FF8A7A)',
                        color: '#2d5f5d',
                        border: 'none',
                        borderRadius: '12px',
                        cursor: 'pointer',
                        boxShadow: '0 4px 12px rgba(0, 0, 0, 0.3)'
                    }}
                >
                    Get Started
                </button>
            </div>
        </div>
    );
}