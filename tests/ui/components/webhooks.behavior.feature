@behavior @dom @interaction
Feature: Webhooks

  Scenario: Edits an eagerly loaded webhook and cancels then confirms deletion
    When I edit a webhook and cancel then confirm removal
    Then Matato edits an eagerly loaded webhook and cancels then confirms deletion
