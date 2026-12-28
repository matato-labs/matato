@behavior @backend
Feature: Automations

  Scenario: Automation CRUD normalizes form values and preserves canonical session ownership
    When I create and edit scheduled automations
    Then automation CRUD normalizes form values and preserves canonical session ownership

  Scenario: Deleting an automation retains its completed conversation after restart
    When I remove a completed automation and restart
    Then deleting an automation retains its completed conversation after restart

  Scenario: Rejected automation input and ownership changes leave jobs and conversations unchanged
    When I submit invalid automation edits and ownership changes
    Then rejected automation input and ownership changes leave jobs and conversations unchanged
