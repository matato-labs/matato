@behavior @dom @interaction
Feature: Bot categories

  Scenario: Collapse and reopen a category
    When I collapse a bot category and press Enter to reopen it
    Then the category expands and its unread bot is available again
