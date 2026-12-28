@behavior @dom @interaction
Feature: Conversation attachment queue

  Scenario: Shows added text when resending an edited queued message with an attachment
    When I resend edited text with an attachment
    Then Matato shows added text when resending an edited queued message with an attachment
