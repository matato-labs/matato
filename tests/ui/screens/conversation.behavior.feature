@behavior @dom @interaction
Feature: Conversation

  Scenario: Shows validation errors for five seconds from the latest attempt and clears them on navigation
    When I repeat a failed validation and navigate away
    Then Matato shows validation errors for five seconds from the latest attempt and clears them on navigation
