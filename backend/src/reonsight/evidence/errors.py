class EvidenceRejected(ValueError):
    """An upload that fails validation. `code` becomes the API error code."""

    def __init__(self, code: str, message: str, status_code: int = 422):
        super().__init__(message)
        self.code, self.status_code = code, status_code
