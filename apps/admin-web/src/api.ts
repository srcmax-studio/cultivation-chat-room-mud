export interface AdminIdentity {
  id: string;
  username: string;
  role: "OPERATOR" | "MODERATOR" | "ADMIN";
}

export class ApiError extends Error {
  constructor(readonly code: string, message: string) {
    super(message);
  }
}

export class AdminApi {
  constructor(private token = sessionStorage.getItem("mud-admin-token") ?? "") {}

  authenticated(): boolean {
    return Boolean(this.token);
  }

  async login(username: string, password: string): Promise<AdminIdentity> {
    const response = await this.request<{ token: string; user: AdminIdentity }>(
      "/v1/admin/auth/login",
      { method: "POST", body: { username, password }, anonymous: true },
    );
    this.token = response.token;
    sessionStorage.setItem("mud-admin-token", response.token);
    sessionStorage.setItem("mud-admin-user", JSON.stringify(response.user));
    return response.user;
  }

  identity(): AdminIdentity | null {
    try {
      return JSON.parse(sessionStorage.getItem("mud-admin-user") ?? "null") as AdminIdentity | null;
    } catch {
      return null;
    }
  }

  async logout(): Promise<void> {
    if (this.token) await this.request("/v1/admin/auth/logout", { method: "POST", body: {} });
    this.token = "";
    sessionStorage.removeItem("mud-admin-token");
    sessionStorage.removeItem("mud-admin-user");
  }

  get<T>(path: string): Promise<T> {
    return this.request<T>(path);
  }

  post<T>(path: string, body: Record<string, unknown>): Promise<T> {
    return this.request<T>(path, { method: "POST", body });
  }

  private async request<T = unknown>(
    path: string,
    options: { method?: string; body?: Record<string, unknown>; anonymous?: boolean } = {},
  ): Promise<T> {
    const response = await fetch(path, {
      method: options.method ?? "GET",
      headers: {
        "content-type": "application/json",
        "x-request-id": crypto.randomUUID(),
        ...(!options.anonymous && this.token ? { authorization: `Bearer ${this.token}` } : {}),
      },
      body: options.body ? JSON.stringify(options.body) : undefined,
    });
    const payload = await response.json() as Record<string, unknown>;
    if (!response.ok) {
      if (response.status === 401) {
        this.token = "";
        sessionStorage.removeItem("mud-admin-token");
      }
      throw new ApiError(String(payload.error ?? "request_failed"), String(payload.message ?? "请求失败"));
    }
    return payload as T;
  }
}
