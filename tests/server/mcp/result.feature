Feature: MCP response previews
  Scenario Outline: Redact worker identity before splitting a long response
    Then the MCP preview for "<path>" hides credentials across its byte limit
    Examples:
      | path                    |
      | internal/agents         |
      | internal/channel-status |
