"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

interface OnboardingDialogProps {
    userName?: string | null;
    onClose?: () => void;
    onCreateProject: () => void;
}

export default function OnboardingDialog({
    userName,
    onClose,
    onCreateProject,
}: OnboardingDialogProps) {
    const router = useRouter();
    const [currentStep, setCurrentStep] = useState(0);

    // ✅ Updated to 4 steps, combining create + join messaging into one step
    const steps = [
        {
            title: "Welcome to Project Pretzel 🥨",
            description: userName
                ? `Hey ${userName}! Let’s get your first project rolling.`
                : "Let’s get your first project rolling.",
            content:
                "Pretzel keeps your jobsite organized — projects, people, schedules, updates, and files — all tied together in one place.\n\nNo more digging through texts, threads, or sticky notes that mysteriously vanish at the worst possible time.",
        },
        {
            title: "Your Home Base: Projects",
            description: "Everything starts with a project.",
            content:
                "Projects are the hub.\n\n• Your team collaborates here\n• Daily activity updates live here\n• Files, photos, and decisions stay connected to the job\n• The Shadow Bot can jump in to help\n\nOnce you’re on a project, the rest of Pretzel unlocks automatically.",
        },
        {
            title: "Create or Join a Project",
            description: "Two paths. Same destination.",
            content:
                "Creating a project?\nYou can get started in under a minute with just a name and address. Add schedules, budgets, and details later as things take shape.\n\nJoining an existing project?\nAsk your Project Coordinator to send you an invite link or have you scan the project QR code. Once you use it, the project will appear here automatically.",
        },
        {
            title: "What Happens Next",
            description: "This is where Pretzel starts earning its keep.",
            content:
                "Once you’re on a project, you can:\n\n• Chat with your team (Teams-style)\n• Upload photos, documents, and updates\n• Track schedules and progress\n• Use AI to summarize activity and next steps\n• Translate messages when needed\n\nFewer surprises. Clearer communication. Better builds.",
        },
    ];

    const currentStepData = steps[currentStep];
    const isLastStep = currentStep === steps.length - 1;

    const handleNext = () => {
        if (isLastStep) {
            onCreateProject();
        } else {
            setCurrentStep((prev) => prev + 1);
        }
    };

    const handleBack = () => {
        if (currentStep === 0) {
            onClose?.();
        } else {
            setCurrentStep((prev) => prev - 1);
        }
    };

    return (
        <div
            style={{
                position: "fixed",
                inset: 0,
                zIndex: 50,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                padding: "16px",
                background: "rgba(0, 0, 0, 0.7)",
                backdropFilter: "blur(4px)",
                // ✅ Match app typography (NavShell uses Manrope)
                fontFamily:
                    "Manrope, system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
            }}
        >
            <div
                style={{
                    background: "white",
                    borderRadius: "24px",
                    padding: "48px",
                    maxWidth: "600px",
                    width: "100%",
                    boxShadow: "0 20px 60px rgba(0, 0, 0, 0.3)",
                }}
            >
                <div style={{ textAlign: "center", marginBottom: "32px" }}>
                    <p
                        style={{
                            fontSize: "10px",
                            letterSpacing: "0.25em",
                            textTransform: "uppercase",
                            color: "#452103",
                            marginBottom: "10px",
                        }}
                    >
                        Project Pretzel
                    </p>

                    <h2
                        style={{
                            fontSize: "28px",
                            fontWeight: 800,
                            marginBottom: "12px",
                            color: "#141B41",
                        }}
                    >
                        {currentStepData.title}
                    </h2>

                    <p
                        style={{
                            fontSize: "14px",
                            color: "#6b7280",
                            lineHeight: 1.5,
                        }}
                    >
                        {currentStepData.description}
                    </p>
                </div>

                <div
                    style={{
                        padding: "22px",
                        background: "#FDFBF7",
                        borderRadius: "16px",
                        marginBottom: "28px",
                        border: "1px solid #E2D7C8",
                    }}
                >
                    <p
                        style={{
                            fontSize: "14px",
                            color: "#374151",
                            whiteSpace: "pre-line",
                            lineHeight: "1.7",
                            margin: 0,
                        }}
                    >
                        {currentStepData.content}
                    </p>
                </div>

                <div
                    style={{
                        display: "flex",
                        justifyContent: "center",
                        gap: "8px",
                        marginBottom: "22px",
                    }}
                >
                    {steps.map((_, idx) => (
                        <div
                            key={idx}
                            style={{
                                width: idx === currentStep ? "32px" : "8px",
                                height: "8px",
                                borderRadius: "999px",
                                background: idx === currentStep ? "#FFC857" : "#d1d5db",
                                transition: "all 0.3s",
                            }}
                        />
                    ))}
                </div>

                <div style={{ display: "flex", gap: "12px" }}>
                    <button
                        onClick={handleBack}
                        style={{
                            flex: 1,
                            padding: "12px 24px",
                            background: "#f3f4f6",
                            border: "none",
                            borderRadius: "14px",
                            fontSize: "14px",
                            fontWeight: 700,
                            cursor: "pointer",
                            color: "#141B41",
                        }}
                    >
                        {currentStep === 0 ? "Skip Tour" : "Back"}
                    </button>

                    <button
                        onClick={handleNext}
                        style={{
                            flex: 1,
                            padding: "12px 24px",
                            background: "linear-gradient(to right, #FFC857, #FC814A)",
                            border: "none",
                            borderRadius: "14px",
                            fontSize: "14px",
                            fontWeight: 800,
                            cursor: "pointer",
                            color: "#141B41",
                            boxShadow: "0 10px 24px rgba(255, 200, 87, 0.25)",
                        }}
                    >
                        {isLastStep ? "Create Project" : "Next"}
                    </button>
                </div>
            </div>
        </div>
    );
}
