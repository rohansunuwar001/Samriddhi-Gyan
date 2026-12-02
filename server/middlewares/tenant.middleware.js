// server/middlewares/tenant.middleware.js

/**
 * TenantResolver
 * Encapsulates resolution strategies to discover the tenant identifier.
 * Follows the Strategy pattern for clean separation of extraction logic.
 */
class TenantResolver {
  /**
   * Strategy 1: Extract from custom request headers (e.g. x-tenant-id)
   * Common for mobile apps, internal services, and automated API clients.
   */
  extractFromHeader(req) {
    return req.headers["x-tenant-id"] || null;
  }

  /**
   * Strategy 2: Extract from authenticated user session / JWT claims
   * Common for logged-in users bound to a specific organization.
   */
  extractFromUser(req) {
    return req.user?.tenantId || req.user?.organizationId || null;
  }

  /**
   * Strategy 3: Extract from subdomain (e.g. "company.yourapp.com")
   * Common for enterprise B2B portals.
   */
  extractFromSubdomain(req) {
    const host = req.headers.host;
    if (!host) return null;

    const parts = host.split(".");
    // Skip apex domains (e.g., localhost, yourapp.com) and standard "www"
    if (parts.length > 2 && parts[0] !== "www") {
      return parts[0];
    }
    return null;
  }

  /**
   * Resolves tenant ID across available strategies in priority order.
   * Priority: Header -> Authenticated User -> Subdomain
   */
  resolve(req) {
    return (
      this.extractFromHeader(req) ||
      this.extractFromUser(req) ||
      this.extractFromSubdomain(req) ||
      null
    );
  }
}

/**
 * TenantMiddleware
 * Class-based middleware orchestrating tenant extraction, request binding, and route guarding.
 */
export class TenantMiddleware {
  constructor(resolver = new TenantResolver()) {
    this.resolver = resolver;

    // Bind methods to preserve class context when passed to Express routing
    this.resolveTenant = this.resolveTenant.bind(this);
    this.requireTenant = this.requireTenant.bind(this);
    this.scopeQuery = this.scopeQuery.bind(this);
  }

  /**
   * Express middleware: Resolves and binds tenant context to req.tenantId.
   * Non-blocking: allows public/global routes to continue without a tenant.
   */
  resolveTenant(req, res, next) {
    try {
      const tenantId = this.resolver.resolve(req);
      req.tenantId = tenantId;
      next();
    } catch (error) {
      console.error("Tenant resolution error:", error.message);
      next(error);
    }
  }

  /**
   * Guard middleware: Blocks requests if tenantId is missing.
   * Useful for routes that strictly require an organizational context.
   */
  requireTenant(req, res, next) {
    if (!req.tenantId) {
      return res.status(400).json({
        success: false,
        message: "Tenant context (x-tenant-id, authenticated user tenant, or subdomain) is required for this route.",
      });
    }
    next();
  }

  /**
   * Helper method: Safely scopes MongoDB / Mongoose query filters to the current tenant.
   *
   * @param {Object} req - Express request object
   * @param {Object} baseFilter - Initial query filter (optional)
   * @returns {Object} Scoped filter with tenantId added if present
   */
  scopeQuery(req, baseFilter = {}) {
    if (req.tenantId) {
      return { ...baseFilter, tenantId: req.tenantId };
    }
    return baseFilter;
  }
}

// Export singleton instance matching the existing authMiddleware pattern in isAuthenticated.js
export const tenantMiddleware = new TenantMiddleware();
export default tenantMiddleware;
