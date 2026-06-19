/**
 * Email template mappings
 * Each template defines:
 * - templateId: Brevo template ID
 * - map: Function that transforms event data into Brevo API payload
 */

export const templates = {
    verify_email: {
        templateId: 5,
        map: (data) => ({
            to: [
                {
                    email: data.email,
                    name: data.name,
                },
            ],
            params: {
                FIRSTNAME: data.name,
                VERIFY_URL: data.verificationUrl,
            },
        }),
    },

    password_reset: {
        templateId: 6,
        map: (data) => ({
            to: [
                {
                    email: data.email,
                    name: data.name,
                },
            ],
            params: {
                FIRSTNAME: data.name,
                RESET_URL: data.resetUrl,
            },
        }),
    },

    welcome: {
        templateId: 7,
        map: (data) => ({
            to: [
                {
                    email: data.email,
                    name: data.name,
                },
            ],
            params: {
                FIRSTNAME: data.name,
                APP_URL: data.appUrl || "https://app.example.com",
            },
        }),
    },

    notification: {
        templateId: 8,
        map: (data) => ({
            to: [
                {
                    email: data.email,
                    name: data.name,
                },
            ],
            params: {
                FIRSTNAME: data.name,
                SUBJECT: data.subject,
                MESSAGE: data.message,
            },
        }),
    },
};

/**
 * Get template configuration by type
 */
export function getTemplate(type) {
    const template = templates[type];
    if (!template) {
        throw new Error(`Unknown email template type: ${type}`);
    }
    return template;
}
