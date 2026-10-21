export interface AppNotification {
    id: number;
    type: string;
    title: string;
    message: string;
    link: string | null;
    data: Record<string, unknown>;
    read: boolean;
    createdAt: string;
}
