@behavior @dom @interaction
Feature: Mermaid sanitization

  Scenario Outline: I render a diagram with <case> configuration
    When I render a diagram with "<case>" configuration
    Then the diagram is sanitized before staging and display

    Examples:
      | case        |
      | plain       |
      | frontmatter |
      | directive   |
