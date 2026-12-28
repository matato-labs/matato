@behavior @backend
Feature: Admission

  Scenario: Invalid delegation is atomic and receipts remain private to the sending session
    When a bot submits invalid delegations and looks up receipts
    Then invalid delegation is atomic and receipts remain private to the sending session
