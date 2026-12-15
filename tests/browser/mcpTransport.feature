@browserMcpDeadline
Feature: Browser MCP request deadlines
  Scenario: A late navigation reply cannot reopen admission or replay a request
    Given a connected browser MCP transport
    When browser navigation receives no reply for 15 seconds
    Then the navigation outcome is uncertain
    And the browser MCP transport refuses to list tools
    When the original navigation reply arrives
    Then the browser MCP transport refuses to list tools
    And only one browser MCP request was sent
