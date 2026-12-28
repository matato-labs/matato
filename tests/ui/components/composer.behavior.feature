@behavior @dom @interaction
Feature: Composer

  Scenario Outline: I edit and submit the <case> composer
    When I edit and submit the "<case>" composer
    Then the composer expands and resets after sending

    Examples:
      | case    |
      | settled |
      | working |
