# Lesson 5

## Vocabulary

| Word | Meaning |
| --- | --- |
| expression | Values and operators that produce a result |
| operator | A symbol that performs an operation |
| integer division (`//`) | Division that keeps the whole-number quotient |
| modulus (`%`) | The remainder after division |
| operand | A value an operator acts on |

## Examples

### 1. Plan buses for a trip

```python
students = 137
seats = 24
full_buses = students // seats
leftover = students % seats

print("Full buses:", full_buses)
print("Students left over:", leftover)
```

Calculate the result by hand first. Then explain what the quotient and remainder mean for the trip.

### 2. Test different values

Change `students` and `seats`. Predict the output before running the program. Include one case that divides evenly and one that leaves a remainder.

## Individual practice

Create a party-planner calculator. Given a number of guests and slices per pizza, report full pizzas, leftover guests, and total pizzas needed. Test with a number that divides evenly and one that leaves a remainder.
