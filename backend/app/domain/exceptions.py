class DomainError(Exception):
    """Base domain exception mapped to safe HTTP errors."""

    def __init__(self, message: str, status_code: int = 400, code: str = "domain_error"):
        super().__init__(message)
        self.message = message
        self.status_code = status_code
        self.code = code


class NotFoundError(DomainError):
    def __init__(self, message: str = "Requested resource was not found."):
        super().__init__(message, status_code=404, code="not_found")


class UnauthorizedError(DomainError):
    def __init__(self, message: str = "Authentication credentials are invalid or missing."):
        super().__init__(message, status_code=401, code="unauthorized")


class ForbiddenError(DomainError):
    def __init__(self, message: str = "You do not have permission to perform this action."):
        super().__init__(message, status_code=403, code="forbidden")


class ConflictError(DomainError):
    def __init__(self, message: str = "Operation conflicts with current state."):
        super().__init__(message, status_code=409, code="conflict")


class ValidationError(DomainError):
    def __init__(self, message: str = "Input validation failed."):
        super().__init__(message, status_code=422, code="validation_error")


class PromptInjectionError(DomainError):
    def __init__(self, message: str = "Potentially unsafe prompt or document payload blocked."):
        super().__init__(message, status_code=400, code="security_blocked")
